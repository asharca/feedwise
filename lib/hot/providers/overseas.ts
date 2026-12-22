import { parseHTML } from "linkedom";
import { parseFeed } from "@/lib/feeds/parser";
import { htmlToText } from "@/lib/utils";
import type { ProviderEntry } from "./dailyhot";

type Adapter = (load: (url: string) => Promise<Response>, now: Date) => Promise<ProviderEntry[]>;

const LIMIT = 30;
const USER_AGENT = "Mozilla/5.0 (compatible; Feedwise/1.0)";

function text(value: string | null | undefined, max = 300): string | null {
  return (value && htmlToText(value).slice(0, max)) || null;
}

function feed(url: string, map?: (entry: ProviderEntry) => ProviderEntry): Adapter {
  return async (load) => {
    const { articles } = parseFeed(await (await load(url)).text(), url);
    return articles.slice(0, LIMIT).flatMap((article) => {
      const title = text(article.title);
      if (!title) return [];
      const entry = {
        title,
        url: article.url,
        cover: article.imageUrl,
        desc: text(article.summary ?? article.contentText),
      };
      return [map ? map(entry) : entry];
    });
  };
}

/** Titles end in " - Publisher" and descriptions only list other publishers' headlines. */
function googleNews(params: string): Adapter {
  return feed(`https://news.google.com/rss?${params}`, (entry) => ({
    ...entry,
    title: entry.title.replace(/ - [^-]+$/, ""),
    desc: null,
  }));
}

/** The feed links every keyword to itself and explains it with related headlines. */
function googleTrends(geo: string): Adapter {
  return async (load) => {
    const xml = await (await load(`https://trends.google.com/trending/rss?geo=${geo}`)).text();
    const { document } = parseHTML(xml);
    return Array.from(document.querySelectorAll("item"), (item) => {
      const field = (name: string) => text(item.getElementsByTagName(name)[0]?.textContent);
      const title = field("title") ?? "";
      const traffic = Number.parseInt((field("ht:approx_traffic") ?? "").replace(/\D/g, ""), 10);
      return {
        title,
        url: `https://trends.google.com/trends/explore?geo=${geo}&q=${encodeURIComponent(title)}`,
        cover: field("ht:picture"),
        desc: field("ht:news_item_title"),
        hot: Number.isFinite(traffic) ? traffic : null,
      };
    }).filter((entry) => entry.title);
  };
}

interface HackerNewsStory {
  id: number;
  title?: string;
  url?: string;
  score?: number;
}

const hackerNews: Adapter = async (load) => {
  const api = "https://hacker-news.firebaseio.com/v0";
  const ids = (await (await load(`${api}/topstories.json`)).json()) as number[];
  const stories = await Promise.all(
    ids
      .slice(0, LIMIT)
      .map(
        async (id) =>
          (await (await load(`${api}/item/${id}.json`)).json()) as HackerNewsStory | null,
      ),
  );
  return stories.flatMap((story) =>
    story?.title
      ? [
          {
            title: story.title,
            url: story.url ?? `https://news.ycombinator.com/item?id=${story.id}`,
            hot: story.score ?? null,
          },
        ]
      : [],
  );
};

interface LobstersStory {
  title: string;
  url: string | null;
  short_id_url: string;
  score: number;
}

const lobsters: Adapter = async (load) => {
  const stories = (await (await load("https://lobste.rs/hottest.json")).json()) as LobstersStory[];
  return stories.slice(0, LIMIT).map((story) => ({
    title: story.title,
    url: story.url || story.short_id_url,
    hot: story.score,
  }));
};

interface WikipediaFeatured {
  mostread?: {
    articles: Array<{
      titles: { normalized: string };
      views: number;
      description?: string;
      thumbnail?: { source: string };
      content_urls: { desktop: { page: string } };
    }>;
  };
}

/** Year indexes are among the most read pages every day of the year. */
const EVERGREEN_PAGE = /^(Deaths in |List of |\d{4} in )/;

const wikipedia: Adapter = async (load, now) => {
  // The ranking for a day appears some hours into it; until then use the previous one.
  for (const daysAgo of [0, 1]) {
    const day = new Date(now.getTime() - daysAgo * 24 * 60 * 60_000)
      .toISOString()
      .slice(0, 10)
      .replaceAll("-", "/");
    const response = await load(`https://en.wikipedia.org/api/rest_v1/feed/featured/${day}`);
    const { mostread } = (await response.json()) as WikipediaFeatured;
    if (!mostread) continue;
    const articles = mostread.articles.filter((a) => !EVERGREEN_PAGE.test(a.titles.normalized));
    return articles.slice(0, LIMIT).map((article) => ({
      title: article.titles.normalized,
      url: article.content_urls.desktop.page,
      cover: article.thumbnail?.source,
      desc: text(article.description),
      hot: article.views,
    }));
  }
  return [];
};

const ADAPTERS: Record<string, Adapter> = {
  bbc: feed("https://feeds.bbci.co.uk/news/world/rss.xml"),
  nytimes: feed("https://rss.nytimes.com/services/xml/rss/nyt/MostViewed.xml"),
  npr: feed("https://feeds.npr.org/1001/rss.xml"),
  "google-news-us": googleNews("hl=en-US&gl=US&ceid=US:en"),
  dw: feed("https://rss.dw.com/rdf/rss-en-top"),
  spiegel: feed("https://www.spiegel.de/schlagzeilen/tops/index.rss"),
  lemonde: feed("https://www.lemonde.fr/rss/plus-lus.xml"),
  "google-news-br": googleNews("hl=pt-BR&gl=BR&ceid=BR:pt-419"),
  "yahoo-japan": feed("https://news.yahoo.co.jp/rss/topics/top-picks.xml"),
  "google-news-kr": googleNews("hl=ko&gl=KR&ceid=KR:ko"),
  toi: feed("https://timesofindia.indiatimes.com/rssfeedmostread.cms"),
  aljazeera: feed("https://www.aljazeera.com/xml/rss/all.xml"),
  hackernews: hackerNews,
  lobsters,
  producthunt: feed("https://www.producthunt.com/feed"),
  hatena: feed("https://b.hatena.ne.jp/hotentry.rss"),
  "google-trends-us": googleTrends("US"),
  "google-trends-gb": googleTrends("GB"),
  "google-trends-jp": googleTrends("JP"),
  "google-trends-in": googleTrends("IN"),
  wikipedia,
};

export function isOverseasHotSource(key: string): boolean {
  return Object.hasOwn(ADAPTERS, key);
}

export function fetchOverseasHotSource(
  key: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  now = new Date(),
): Promise<ProviderEntry[]> {
  const signal = AbortSignal.timeout(timeoutMs);
  return ADAPTERS[key](async (url) => {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT },
      signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`热榜源请求失败（HTTP ${response.status}）`);
    return response;
  }, now);
}
