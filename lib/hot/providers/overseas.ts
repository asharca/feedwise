import { parseHTML } from "linkedom";
import { parseFeed } from "@/lib/feeds/parser";
import { htmlToText } from "@/lib/utils";
import type { ProviderEntry } from "./dailyhot";

type Load = (
  url: string,
  init?: { method?: string; body?: string; headers?: Record<string, string> },
) => Promise<Response>;
type Adapter = (load: Load, now: Date) => Promise<ProviderEntry[]>;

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

interface HackerNewsAlgoliaResponse {
  hits?: Array<{
    objectID: string;
    title?: string | null;
    url?: string | null;
    points?: number | null;
  }>;
}

const HN_ITEM_CONCURRENCY = 6;

async function fetchHackerNewsFirebase(load: Load): Promise<ProviderEntry[]> {
  const api = "https://hacker-news.firebaseio.com/v0";
  const ids = ((await (await load(`${api}/topstories.json`)).json()) as number[]).slice(0, LIMIT);
  if (!ids.length) return [];
  const stories = Array.from<HackerNewsStory | null>({ length: ids.length }).fill(null);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(HN_ITEM_CONCURRENCY, ids.length) }, async () => {
      while (cursor < ids.length) {
        const index = cursor++;
        try {
          stories[index] = (await (
            await load(`${api}/item/${ids[index]}.json`)
          ).json()) as HackerNewsStory | null;
        } catch {
          // Tolerate individual item failures rather than failing the whole board.
        }
      }
    }),
  );
  const entries = stories.flatMap((story) =>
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
  const minimum = Math.min(10, Math.ceil(ids.length / 2));
  if (entries.length < minimum) {
    throw new Error(`Hacker News 仅获取到 ${entries.length}/${ids.length} 条`);
  }
  return entries;
}

async function fetchHackerNewsAlgolia(load: Load): Promise<ProviderEntry[]> {
  const payload = (await (
    await load(`https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${LIMIT}`)
  ).json()) as HackerNewsAlgoliaResponse;
  return (payload.hits ?? []).flatMap((hit) =>
    hit.title
      ? [
          {
            title: hit.title,
            url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
            hot: hit.points ?? null,
          },
        ]
      : [],
  );
}

const hackerNews: Adapter = async (load) => {
  try {
    return await fetchHackerNewsFirebase(load);
  } catch (firebaseError) {
    try {
      const entries = await fetchHackerNewsAlgolia(load);
      if (entries.length) return entries;
    } catch {
      // Surface the primary upstream error when fallback also fails.
    }
    throw firebaseError;
  }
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

/** X has no public trends API; trends24 lists them hourly, the latest hour first. */
function xTrends(page: string): Adapter {
  return async (load) => {
    const { document } = parseHTML(await (await load(`https://trends24.in/${page}/`)).text());
    const latest = document.querySelector(".trend-card__list");
    return Array.from(latest?.querySelectorAll("li") ?? [])
      .slice(0, LIMIT)
      .flatMap((item) => {
        const title = text(item.querySelector(".trend-link")?.textContent);
        if (!title) return [];
        const posts = Number(item.querySelector(".tweet-count")?.getAttribute("data-count"));
        return [
          { title, url: `https://x.com/search?q=${encodeURIComponent(title)}`, hot: posts || null },
        ];
      });
  };
}

interface BlueskyTrends {
  trends: Array<{ displayName: string; description?: string; link: string; postCount: number }>;
}

const bluesky: Adapter = async (load) => {
  const response = await load(
    "https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25",
  );
  const { trends } = (await response.json()) as BlueskyTrends;
  return trends.map((trend) => ({
    title: trend.displayName,
    url: new URL(trend.link, "https://bsky.app").toString(),
    desc: text(trend.description),
    hot: trend.postCount,
  }));
};

interface MastodonLink {
  url: string;
  title: string;
  description: string;
  language: string | null;
  image: string | null;
  /** One entry per day, today first. */
  history: Array<{ accounts: string }>;
}

const mastodon: Adapter = async (load) => {
  const response = await load("https://mastodon.social/api/v1/trends/links?limit=20");
  const links = (await response.json()) as MastodonLink[];
  // The board is declared English, which event clustering relies on.
  return links.flatMap((link) => {
    const title = text(link.title);
    if (!title || !link.language?.startsWith("en")) return [];
    return [
      {
        title,
        url: link.url,
        cover: link.image,
        desc: text(link.description),
        // Today's count alone would drop to zero at midnight UTC.
        hot: link.history.slice(0, 2).reduce((sum, day) => sum + Number(day.accounts), 0),
      },
    ];
  });
};

interface CveRecord {
  containers?: {
    cna?: {
      title?: string;
      affected?: Array<{ vendor?: string }>;
      descriptions?: Array<{ lang: string; value: string }>;
    };
  };
}

/** Sightings older than this no longer count, or decade-old router bugs would lead forever. */
const CVE_WINDOW_DAYS = 2;

/** Vulnerabilities by how often CIRCL sees them mentioned on social networks, blogs and feeds. */
const cve: Adapter = async (load, now) => {
  const api = "https://vulnerability.circl.lu/api";
  const from = new Date(now.getTime() - CVE_WINDOW_DAYS * 24 * 60 * 60_000)
    .toISOString()
    .slice(0, 10);
  const ranking = (await (
    await load(`${api}/stats/vulnerability/most_sighted?date_from=${from}&limit=${LIMIT}`)
  ).json()) as Array<{ vulnerability: string; count: number }>;
  if (!ranking.length) return [];
  const details = (await (
    await load(`${api}/vulnerability/bulk`, {
      method: "POST",
      body: JSON.stringify({ ids: ranking.map((entry) => entry.vulnerability) }),
    })
  ).json()) as { data: Array<{ id: string; vulnerability: CveRecord | null }> };
  const records = new Map(details.data.map((entry) => [entry.id, entry.vulnerability]));
  return ranking.map(({ vulnerability, count }) => {
    const id = vulnerability.toUpperCase();
    const cna = records.get(vulnerability)?.containers?.cna;
    const desc = text(cna?.descriptions?.find((entry) => entry.lang.startsWith("en"))?.value);
    const vendor = cna?.affected?.[0]?.vendor;
    // Some vendors, Apple among them, publish without a title.
    const untitled = [vendor === "n/a" ? null : vendor, desc?.split(". ")[0]]
      .filter(Boolean)
      .join(": ");
    return {
      title: `${id} ${text(cna?.title) ?? untitled}`.trim(),
      url: `https://vulnerability.circl.lu/vuln/${id}`,
      desc,
      hot: count,
    };
  });
};

interface CisaKevCatalog {
  vulnerabilities?: Array<{
    cveID: string;
    vendorProject?: string;
    product?: string;
    vulnerabilityName?: string;
    dateAdded?: string;
    shortDescription?: string;
    knownRansomwareCampaignUse?: string;
    notes?: string;
  }>;
}

/** Official CISA catalog of vulnerabilities confirmed actively exploited in the wild. */
const cisaKev: Adapter = async (load) => {
  const catalog = (await (
    await load("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json")
  ).json()) as CisaKevCatalog;
  const entries = (catalog.vulnerabilities ?? []).map((item, index) => ({ item, index }));
  entries.sort(
    (a, b) =>
      (b.item.dateAdded ?? "").localeCompare(a.item.dateAdded ?? "") || b.index - a.index,
  );
  return entries.slice(0, LIMIT).map(({ item }) => {
    const id = item.cveID.toUpperCase();
    const label =
      text(item.vulnerabilityName) ??
      [item.vendorProject, item.product].filter(Boolean).join(" ");
    const advisoryUrl = item.notes
      ?.split(/\s*;\s*/)
      .map((part) => part.trim())
      .find((part) => /^https?:\/\/\S+$/i.test(part));
    const descText = text(item.shortDescription);
    const ransomware = item.knownRansomwareCampaignUse === "Known";
    return {
      title: `${id} ${label}`.trim(),
      url:
        advisoryUrl ??
        `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${encodeURIComponent(id)}`,
      desc: ransomware && descText ? `[勒索软件利用] ${descText}` : descText,
    };
  });
};

interface GhsaAdvisory {
  ghsa_id: string;
  cve_id?: string | null;
  summary?: string | null;
  description?: string | null;
  html_url?: string | null;
  cvss?: { score?: number | null } | null;
}

/** GitHub-reviewed critical advisories across open-source ecosystems. */
const ghsa: Adapter = async (load) => {
  const list = (await (
    await load(
      `https://api.github.com/advisories?severity=critical&type=reviewed&per_page=${LIMIT}`,
      { headers: { Accept: "application/vnd.github+json" } },
    )
  ).json()) as GhsaAdvisory[];
  return list.slice(0, LIMIT).flatMap((advisory) => {
    const summary = text(advisory.summary);
    const url = advisory.html_url;
    if (!summary || !url) return [];
    const ids = [advisory.cve_id?.toUpperCase(), advisory.ghsa_id.toUpperCase()]
      .filter(Boolean)
      .join(" / ");
    return [
      {
        title: `${ids} ${summary}`.trim(),
        url,
        desc: text(advisory.description),
        hot: typeof advisory.cvss?.score === "number" ? advisory.cvss.score : null,
      },
    ];
  });
};

const OSS_SEC_MESSAGE_HREF = /^\d{1,2}\/\d+$/;
const OSS_SEC_REPLY = /^re:\s*/i;

async function fetchOssSecurityMonth(load: Load, year: number, month: number): Promise<ProviderEntry[]> {
  const mm = String(month).padStart(2, "0");
  const base = `https://www.openwall.com/lists/oss-security/${year}/${mm}/`;
  const { document } = parseHTML(await (await load(base)).text());
  const rows: ProviderEntry[] = [];
  for (const anchor of Array.from(document.querySelectorAll("a"))) {
    const href = anchor.getAttribute("href")?.trim();
    if (!href || !OSS_SEC_MESSAGE_HREF.test(href)) continue;
    const title = text(anchor.textContent);
    if (!title || OSS_SEC_REPLY.test(title)) continue;
    rows.push({ title, url: new URL(href, base).toString() });
  }
  return rows.reverse();
}

/** Primary open-source security disclosure mailing list (often hours ahead of press coverage). */
const ossSecurity: Adapter = async (load, now) => {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const entries = await fetchOssSecurityMonth(load, year, month);
  if (entries.length < 15) {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    try {
      entries.push(...(await fetchOssSecurityMonth(load, prevYear, prevMonth)));
    } catch {
      // Current month already returned valid disclosures.
    }
  }
  return entries.slice(0, LIMIT);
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
  "cisa-kev": cisaKev,
  cve,
  ghsa,
  "oss-security": ossSecurity,
  thehackernews: feed("https://feeds.feedburner.com/TheHackersNews"),
  bleepingcomputer: feed("https://www.bleepingcomputer.com/feed/"),
  "x-us": xTrends("united-states"),
  "x-jp": xTrends("japan"),
  bluesky,
  mastodon,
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
  return ADAPTERS[key](async (url, init) => {
    const response = await fetchImpl(url, {
      ...init,
      headers: {
        "User-Agent": USER_AGENT,
        ...(init?.body && { "Content-Type": "application/json" }),
        ...init?.headers,
      },
      signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`热榜源请求失败（HTTP ${response.status}）`);
    return response;
  }, now);
}
