import { getJobQueue } from "@/lib/jobs/queue";
import { activeReaders } from "@/lib/db/queries/radar";

export const RADAR_QUEUE = "hot.radar";
export async function enqueueRadar(userIds?: string[]) {
  if (userIds && !userIds.length) return;
  const users = await activeReaders(userIds);
  if (!users.length) return;
  await getJobQueue(RADAR_QUEUE).addBulk(
    users.map(({ userId }) => ({
      name: "refresh",
      data: { userId },
      opts: {
        deduplication: { id: `radar-${userId}` },
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    })),
  );
}
