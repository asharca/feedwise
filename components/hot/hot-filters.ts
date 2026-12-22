import type { HotCategory, HotEventSummary } from "@/lib/hot/types";

export const CATEGORY_OPTIONS: Array<{ value: HotCategory | "all"; label: string }> = [
  { value: "all", label: "全部" },
  { value: "news", label: "新闻" },
  { value: "tech", label: "科技" },
  { value: "community", label: "社区" },
  { value: "entertainment", label: "娱乐" },
];

export type EventScope = "all" | "global" | "cn" | "overseas" | "followed";
export type EventSort = "score" | "delta" | "newest";

export function eventRegions(event: Pick<HotEventSummary, "sources">) {
  return [...new Set(event.sources.map((entry) => entry.source.region))];
}

export function selectEvents(
  events: HotEventSummary[],
  { scope, category, sort }: { scope: EventScope; category: HotCategory | "all"; sort: EventSort },
): HotEventSummary[] {
  return events
    .filter((event) => {
      const regions = eventRegions(event);
      if (scope === "global" && regions.length < 2) return false;
      if (scope === "cn" && !regions.includes("cn")) return false;
      if (scope === "overseas" && regions.every((region) => region === "cn")) return false;
      if (scope === "followed" && !event.followed) return false;
      return (
        category === "all" || event.sources.some((entry) => entry.source.category === category)
      );
    })
    .sort((a, b) =>
      sort === "newest"
        ? b.firstSeenAt.localeCompare(a.firstSeenAt) || b.score - a.score
        : b[sort] - a[sort] || b.score - a.score,
    );
}
