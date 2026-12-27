import { Worker } from "bullmq";
import { getConnection } from "@/lib/jobs/queue";
import { RADAR_QUEUE } from "@/lib/jobs/queues/radar";
import { refreshRadar } from "@/lib/radar/refresh";

export function startRadarWorker() {
  const worker = new Worker<{ userId: string }>(
    RADAR_QUEUE,
    async (job) => {
      // Changes while a refresh runs must be able to enqueue a successor.
      await job.removeDeduplicationKey();
      await refreshRadar(job.data.userId);
    },
    { connection: getConnection() },
  );
  worker.on("failed", (_job, error) => console.error("[radar] refresh failed", error.name));
  return worker;
}
