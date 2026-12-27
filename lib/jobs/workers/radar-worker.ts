import { Worker } from "bullmq";
import { activeReaders } from "@/lib/db/queries/radar";
import { getConnection, getJobQueue } from "@/lib/jobs/queue";
import { refreshRadar } from "@/lib/radar/refresh";

const queueName = "hot.radar";

export async function scheduleRadar() {
  const users = await activeReaders();
  if (!users.length) return;
  await getJobQueue(queueName).addBulk(
    users.map(({ userId }) => ({
      name: "refresh",
      data: { userId },
      opts: { jobId: `radar-${userId}`, removeOnComplete: true, removeOnFail: true },
    })),
  );
}

export function startRadarWorker() {
  // Don't hold up ingestion or the maintenance queue while fetching reports and running models.
  const worker = new Worker<{ userId: string }>(queueName, (job) => refreshRadar(job.data.userId), {
    connection: getConnection(),
  });
  worker.on("failed", (_job, error) => console.error("[radar] refresh failed", error.name));
  return worker;
}
