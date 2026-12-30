export type HotCategory = "news" | "tech" | "security" | "community" | "entertainment";
export type HotRegion =
  | "cn"
  | "us"
  | "gb"
  | "de"
  | "fr"
  | "jp"
  | "kr"
  | "in"
  | "br"
  | "qa"
  | "global";
export type HotLang = "zh" | "en" | "de" | "fr" | "ja" | "ko" | "pt";

export interface HotSourceInfo {
  key: string;
  name: string;
  category: HotCategory;
  region: HotRegion;
  lang: HotLang;
  homeUrl: string | null;
}

export interface HotItem {
  id: string;
  title: string;
  url: string;
  rank: number;
  heat: number | null;
  rankDelta: number | null;
  isNew: boolean;
  firstSeenAt: string;
  cover: string | null;
  desc: string | null;
}

export interface HotBoard {
  source: HotSourceInfo;
  status: "ok" | "error" | "empty";
  error: string | null;
  fetchedAt: string | null;
  items: HotItem[];
}

export interface HotCluster {
  /** Event id, for /hot/events/[id]. */
  id: string;
  title: string;
  sources: Array<{ source: HotSourceInfo; title: string; url: string; rank: number }>;
}

export interface HotEventSummary extends HotCluster {
  score: number;
  /** Change over the last three hours. */
  delta: number;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Scores over the last day, oldest first. */
  trend: number[];
  followed: boolean;
}

/** One report about an event, including those that have left the boards. */
export interface HotEventReport {
  id: string;
  source: HotSourceInfo;
  title: string;
  url: string;
  rank: number | null;
  peakRank: number;
  firstSeenAt: string;
}

export interface HotEventArticle {
  id: string;
  title: string;
  feedTitle: string | null;
  publishedAt: string;
}

export interface HotEventDetail {
  id: string;
  title: string;
  score: number;
  peakScore: number;
  firstSeenAt: string;
  lastSeenAt: string;
  points: Array<{ at: string; score: number; sources: number }>;
  /** Newest first. */
  reports: HotEventReport[];
  /** Matching articles from the reader's own subscriptions. */
  articles: HotEventArticle[];
  follow: { channelIds: string[] } | null;
}

export interface HotTrending {
  rising: Array<HotItem & { source: HotSourceInfo }>;
  crossPlatform: HotCluster[];
}

export interface NormalizedHotItem {
  itemKey: string;
  title: string;
  url: string;
  cover: string | null;
  desc: string | null;
  heat: number | null;
  rank: number;
}
