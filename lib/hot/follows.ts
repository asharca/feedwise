import {
  markFollowNotified,
  readCurrentReports,
  readDueFollows,
} from "@/lib/db/queries/hot-events";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { followMessage } from "./event-message";

/** Push coverage that joined followed events since each follower's last push. */
export async function notifyEventFollowers(now: Date): Promise<void> {
  const follows = await readDueFollows(now);
  const reports = await readCurrentReports([...new Set(follows.map((follow) => follow.eventId))]);
  for (const { userId, eventId, channelIds, notifiedAt, title } of follows) {
    const fresh = reports.filter(
      (report) => report.eventId === eventId && report.joinedAt > notifiedAt,
    );
    if (!fresh.length) continue;
    // Marked first: after a crash a missed push is better than a repeated one.
    await markFollowNotified(userId, eventId, now);
    const message = followMessage(
      { id: eventId, title },
      fresh.map((report) => ({ hotSource: report.sourceKey, title: report.title })),
    );
    await Promise.all(
      channelIds.map((channelId) => enqueueNotification({ userId, channelId, message })),
    );
  }
}
