import type { NotifyMessage } from "@/lib/notify/message";
import { REGION_LABELS } from "./regions";
import { getHotSource } from "./sources";

const MAX_LINES = 5;

type ReportLine = { hotSource: string; title: string };

function pageUrl(path: string) {
  return `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}${path}`;
}

function listLines(lines: string[]): string {
  const shown = lines.slice(0, MAX_LINES);
  if (lines.length > MAX_LINES) shown.push(`另有 ${lines.length - MAX_LINES} 条`);
  return shown.join("\n");
}

function reportLine({ hotSource, title }: ReportLine) {
  const source = getHotSource(hotSource);
  return source ? `${source.name}（${REGION_LABELS[source.region]}）：${title}` : title;
}

export function followMessage(
  event: { id: string; title: string },
  reports: ReportLine[],
): NotifyMessage {
  return {
    title: `${event.title}：新增 ${reports.length} 条报道`,
    body: listLines(reports.map(reportLine)),
    url: pageUrl(`/hot/events/${event.id}`),
    deepLink: `feedwise://hot?url=${encodeURIComponent(pageUrl(`/hot/events/${event.id}`))}`,
    source: "关注的热点",
    radarSlot: "instant",
  };
}
