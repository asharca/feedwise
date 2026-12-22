import {
  markFollowNotified,
  readCurrentReports,
  readDueFollows,
} from "@/lib/db/queries/hot-events";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import type { NotifyMessage } from "@/lib/notify/message";
import { REGION_LABELS } from "./regions";
import { getHotSource } from "./sources";

/** New coverage is collected for this long rather than pushed one report at a time. */
const NOTIFY_INTERVAL_MS = 30 * 60_000;
const MAX_LINES = 5;

export function followMessage(
  event: { id: string; title: string },
  reports: Array<{ sourceKey: string; title: string }>,
): NotifyMessage {
  const lines = reports.slice(0, MAX_LINES).map(({ sourceKey, title }) => {
    const source = getHotSource(sourceKey);
    return source ? `${source.name}（${REGION_LABELS[source.region]}）：${title}` : title;
  });
  if (reports.length > MAX_LINES) lines.push(`另有 ${reports.length - MAX_LINES} 条`);
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return {
    title: `${event.title}：新增 ${reports.length} 条报道`,
    body: lines.join("\n"),
    url: `${origin}/hot/events/${event.id}`,
    deepLink: "feedwise://hot",
    source: "关注的热点",
  };
}

/** Push coverage that joined followed events since each follower's last push. */
export async function notifyEventFollowers(now: Date): Promise<void> {
  const follows = await readDueFollows(new Date(now.getTime() - NOTIFY_INTERVAL_MS));
  const reports = await readCurrentReports([...new Set(follows.map((follow) => follow.eventId))]);
  for (const { userId, eventId, channelIds, notifiedAt, title } of follows) {
    const fresh = reports.filter(
      (report) => report.eventId === eventId && report.joinedAt > notifiedAt,
    );
    if (!fresh.length) continue;
    // Marked first: after a crash a missed push is better than a repeated one.
    await markFollowNotified(userId, eventId, now);
    const message = followMessage({ id: eventId, title }, fresh);
    await Promise.all(
      channelIds.map((channelId) => enqueueNotification({ userId, channelId, message })),
    );
  }
}
