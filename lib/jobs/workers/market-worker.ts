import { Worker } from "bullmq";
import { claimDueMarketTickers, pruneOldCryptoPoints } from "@/lib/db/queries/market";
import { enqueueMarketFetch, getConnection } from "@/lib/jobs/queue";
import { ensureDefaultMarketCatalog } from "@/lib/market/catalog";
import { ingestMarketTicker } from "@/lib/market/ingest";

export function startMarketWorker() {
  const worker = new Worker<{ tickerId: string }>(
    "market.fetch",
    async (job) => {
      return ingestMarketTicker(job.data.tickerId);
    },
    { connection: getConnection(), concurrency: 4 },
  );
  worker.on("failed", (job, error) => {
    console.error(`[market-worker] ${job?.id} failed:`, error.message);
  });
  return worker;
}

export async function scheduleMarketRefreshes(now = new Date()) {
  await ensureDefaultMarketCatalog();
  // Prune high-frequency crypto points older than 7 days (keeping top-of-hour points)
  await pruneOldCryptoPoints(new Date(now.getTime() - 7 * 24 * 60 * 60_000));

  const due = await claimDueMarketTickers(50);
  await Promise.all(due.map((row) => enqueueMarketFetch(row.id)));
  return due.length;
}
