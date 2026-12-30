import type { HotCategory, HotEventSummary } from "@/lib/hot/types";

export const CATEGORY_OPTIONS: Array<{ value: HotCategory | "all"; label: string }> = [
  { value: "all", label: "全部" },
  { value: "news", label: "新闻" },
  { value: "tech", label: "科技" },
  { value: "security", label: "安全漏洞" },
  { value: "community", label: "社区" },
  { value: "entertainment", label: "娱乐" },
];

const VULN_ID_RE = /\b(?:CVE-\d{4}-\d{4,}|GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}|OVE-\d{8}-\d{4})\b/gi;
const LEADING_VULN_PREFIX_RE =
  /^(?:(?:CVE-\d{4}-\d{4,}|GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}|OVE-\d{8}-\d{4})(?:\s*[/,·:]\s*|\s+))+/i;

export function extractVulnIds(text: string): string[] {
  const ids = new Set<string>();
  for (const match of text.matchAll(VULN_ID_RE)) {
    ids.add(match[0].toUpperCase());
  }
  return [...ids];
}

export function stripVulnIdPrefix(title: string): string {
  const stripped = title.replace(LEADING_VULN_PREFIX_RE, "").replace(/^[-:–—\s]+/, "").trim();
  return stripped.length >= 6 ? stripped : title;
}

export function isSecurityEvent(event: Pick<HotEventSummary, "title" | "sources">): boolean {
  if (event.sources.some((entry) => entry.source.category === "security")) return true;
  if (extractVulnIds(event.title).length > 0) return true;
  return event.sources.some((entry) => extractVulnIds(entry.title).length > 0);
}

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
