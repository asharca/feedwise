import type { HotCategory, HotLang, HotRegion, HotSourceInfo } from "./types";

export interface HotSource extends HotSourceInfo {
  intervalMinutes: number;
  /**
   * What makes an entry "the same" between fetches. Search boards use the
   * title: their links differ between upstreams, which would turn the whole
   * board into new items whenever a fallback kicks in.
   */
  identity: "url" | "title";
  /** Entries are search keywords; `desc` holds the headline that explains them. */
  keywords: boolean;
  /** Listed newest first, so moving up the list says nothing about popularity. */
  chronological: boolean;
  /** Rules that name this board also alert on entries no other board has. */
  standalone: boolean;
}

function source(
  key: string,
  name: string,
  category: HotCategory,
  homeUrl: string,
  options: Partial<HotSource> = {},
): HotSource {
  return {
    key,
    name,
    category,
    homeUrl,
    region: "cn",
    lang: "zh",
    intervalMinutes: 20,
    identity: "url",
    keywords: false,
    chronological: false,
    standalone: false,
    ...options,
  };
}

function overseas(
  key: string,
  name: string,
  category: HotCategory,
  region: HotRegion,
  lang: HotLang,
  homeUrl: string,
  options: Partial<HotSource> = {},
): HotSource {
  return source(key, name, category, homeUrl, { region, lang, intervalMinutes: 30, ...options });
}

function googleTrends(geo: string, country: string, region: HotRegion, lang: HotLang) {
  return overseas(
    `google-trends-${region}`,
    `Google 趋势 ${country}`,
    "community",
    region,
    lang,
    `https://trends.google.com/trending?geo=${geo}`,
    { identity: "title", keywords: true },
  );
}

function xTrends(country: string, region: HotRegion, lang: HotLang, page: string) {
  return overseas(
    `x-${region}`,
    `X 趋势 ${country}`,
    "community",
    region,
    lang,
    `https://trends24.in/${page}/`,
    { identity: "title", keywords: true },
  );
}

// Display order is intentional. Temporarily unavailable upstreams stay visible.
export const HOT_SOURCES: readonly HotSource[] = [
  source("thepaper", "澎湃新闻", "news", "https://www.thepaper.cn"),
  source("qq-news", "腾讯新闻", "news", "https://news.qq.com"),
  source("netease-news", "网易新闻", "news", "https://news.163.com"),
  source("weibo", "微博热搜", "news", "https://s.weibo.com/top/summary", { identity: "title" }),
  source("toutiao", "今日头条", "news", "https://www.toutiao.com"),
  source("baidu", "百度热搜", "news", "https://top.baidu.com", { identity: "title" }),
  source("36kr", "36氪", "tech", "https://36kr.com"),
  source("ithome", "IT之家", "tech", "https://www.ithome.com"),
  source("sspai", "少数派", "tech", "https://sspai.com"),
  source("juejin", "稀土掘金", "tech", "https://juejin.cn"),
  source("v2ex", "V2EX", "tech", "https://www.v2ex.com"),
  source("hellogithub", "HelloGitHub", "tech", "https://hellogithub.com"),
  source("ifanr", "爱范儿", "tech", "https://www.ifanr.com"),
  source("huxiu", "虎嗅", "tech", "https://www.huxiu.com"),
  source("coolapk", "酷安", "tech", "https://www.coolapk.com"),
  source("zhihu", "知乎热榜", "community", "https://www.zhihu.com/hot"),
  source("tieba", "百度贴吧", "community", "https://tieba.baidu.com"),
  source("hupu", "虎扑", "community", "https://www.hupu.com"),
  source("bilibili", "B站热门", "entertainment", "https://www.bilibili.com"),
  source("douyin", "抖音热点", "entertainment", "https://www.douyin.com"),
  source("douban-movie", "豆瓣电影", "entertainment", "https://movie.douban.com"),
  source("weread", "微信读书", "entertainment", "https://weread.qq.com"),

  overseas("bbc", "BBC World", "news", "gb", "en", "https://www.bbc.com/news/world"),
  overseas("nytimes", "纽约时报热读", "news", "us", "en", "https://www.nytimes.com/trending/"),
  overseas("npr", "NPR", "news", "us", "en", "https://www.npr.org"),
  overseas("google-news-us", "Google 新闻 美国", "news", "us", "en", "https://news.google.com"),
  overseas("dw", "德国之声", "news", "de", "en", "https://www.dw.com/en"),
  overseas("spiegel", "明镜周刊", "news", "de", "de", "https://www.spiegel.de"),
  overseas("lemonde", "世界报热读", "news", "fr", "fr", "https://www.lemonde.fr"),
  overseas("google-news-br", "Google 新闻 巴西", "news", "br", "pt", "https://news.google.com"),
  overseas("yahoo-japan", "Yahoo! Japan", "news", "jp", "ja", "https://news.yahoo.co.jp"),
  overseas("google-news-kr", "Google 新闻 韩国", "news", "kr", "ko", "https://news.google.com"),
  overseas("toi", "印度时报热读", "news", "in", "en", "https://timesofindia.indiatimes.com"),
  overseas("aljazeera", "半岛电视台", "news", "qa", "en", "https://www.aljazeera.com", {
    chronological: true,
  }),
  overseas("hackernews", "Hacker News", "tech", "us", "en", "https://news.ycombinator.com"),
  overseas("lobsters", "Lobsters", "tech", "us", "en", "https://lobste.rs"),
  overseas("producthunt", "Product Hunt", "tech", "us", "en", "https://www.producthunt.com"),
  overseas(
    "cisa-kev",
    "CISA 在野利用",
    "security",
    "us",
    "en",
    "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
    { intervalMinutes: 120, chronological: true, standalone: true },
  ),
  overseas("cve", "CVE 热议", "security", "global", "en", "https://vulnerability.circl.lu", {
    intervalMinutes: 60,
    standalone: true,
  }),
  overseas("ghsa", "GitHub 严重通告", "security", "global", "en", "https://github.com/advisories", {
    intervalMinutes: 60,
    chronological: true,
    standalone: true,
  }),
  overseas(
    "oss-security",
    "oss-security",
    "security",
    "global",
    "en",
    "https://www.openwall.com/lists/oss-security/",
    { intervalMinutes: 60, chronological: true },
  ),
  overseas("thehackernews", "The Hacker News", "security", "us", "en", "https://thehackernews.com", {
    chronological: true,
  }),
  overseas(
    "bleepingcomputer",
    "BleepingComputer",
    "security",
    "us",
    "en",
    "https://www.bleepingcomputer.com",
    { chronological: true },
  ),
  xTrends("美国", "us", "en", "united-states"),
  xTrends("日本", "jp", "ja", "japan"),
  overseas("bluesky", "Bluesky 热议", "community", "global", "en", "https://bsky.app"),
  overseas(
    "mastodon",
    "Mastodon 热链",
    "community",
    "global",
    "en",
    "https://mastodon.social/explore/links",
  ),
  overseas("hatena", "Hatena 热门", "community", "jp", "ja", "https://b.hatena.ne.jp/hotentry/all"),
  googleTrends("US", "美国", "us", "en"),
  googleTrends("GB", "英国", "gb", "en"),
  googleTrends("JP", "日本", "jp", "ja"),
  googleTrends("IN", "印度", "in", "en"),
  overseas("wikipedia", "维基百科热读", "community", "global", "en", "https://en.wikipedia.org", {
    intervalMinutes: 180,
  }),
];

export function getHotSource(key: string): HotSource | undefined {
  return HOT_SOURCES.find((entry) => entry.key === key);
}

export function sourceInfo(source: HotSourceInfo): HotSourceInfo {
  const { key, name, category, region, lang, homeUrl } = source;
  return { key, name, category, region, lang, homeUrl };
}

/** The text that says what an entry is about, for comparing entries across sources. */
export function subjectText(source: HotSource, item: { title: string; desc: string | null }) {
  return source.keywords && item.desc ? `${item.title}: ${item.desc}` : item.title;
}

export function refreshDelayMs(source: HotSource, failures: number): number {
  return Math.max(10, source.intervalMinutes) * 60_000 * 2 ** Math.min(3, Math.max(0, failures));
}
