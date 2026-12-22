export type HotCategory = "news" | "tech" | "community" | "entertainment";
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
  title: string;
  sources: Array<{ source: HotSourceInfo; title: string; url: string; rank: number }>;
}

/** Persisted form of a cluster; source details are resolved from config on read. */
export interface StoredHotCluster {
  title: string;
  members: Array<{ sourceKey: string; title: string; url: string; rank: number }>;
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
