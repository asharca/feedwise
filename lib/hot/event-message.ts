import type { NotifyMessage } from "@/lib/notify/message";
import { REGION_LABELS } from "./regions";
import { getHotSource } from "./sources";

const MAX_LINES = 5;

export interface NotifiedEvent {
  id: string;
  title: string;
  score: number;
  reports: Array<{ hotSource: string; title: string }>;
}

function pageUrl(path: string) {
  return `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}${path}`;
}

function listLines(lines: string[]): string {
  const shown = lines.slice(0, MAX_LINES);
  if (lines.length > MAX_LINES) shown.push(`另有 ${lines.length - MAX_LINES} 条`);
  return shown.join("\n");
}

function reportLine({ hotSource, title }: NotifiedEvent["reports"][number]) {
  const source = getHotSource(hotSource);
  return source ? `${source.name}（${REGION_LABELS[source.region]}）：${title}` : title;
}

export function followMessage(
  event: Pick<NotifiedEvent, "id" | "title">,
  reports: NotifiedEvent["reports"],
): NotifyMessage {
  return {
    title: `${event.title}：新增 ${reports.length} 条报道`,
    body: listLines(reports.map(reportLine)),
    url: pageUrl(`/hot/events/${event.id}`),
    deepLink: "feedwise://hot",
    source: "关注的热点",
  };
}

export function eventSummary({ score, reports }: Pick<NotifiedEvent, "score" | "reports">) {
  return `热度 ${Math.round(score)} · ${reports.length} 个平台`;
}

/** One push per rule and run, however many events it matched. */
export function ruleEventsMessage(ruleName: string, events: NotifiedEvent[]): NotifyMessage {
  const [event] = events;
  const content =
    events.length === 1
      ? {
          title: event.title,
          body: `${eventSummary(event)}\n${listLines(event.reports.map(reportLine))}`,
          url: pageUrl(`/hot/events/${event.id}`),
        }
      : {
          title: `「${ruleName}」有 ${events.length} 个热点`,
          body: listLines(events.map((item) => `${item.title}（${eventSummary(item)}）`)),
          url: pageUrl("/hot"),
        };
  return { ...content, deepLink: "feedwise://hot", source: ruleName };
}
