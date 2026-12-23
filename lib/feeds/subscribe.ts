import { findFeedByUrl } from "@/lib/db/queries/feeds";
import { subscribeFeed } from "@/lib/db/queries/mcp";
import { FeedError, classifyError, humanMessage } from "@/lib/feeds/feed-error";
import { preflightFeed } from "@/lib/feeds/fetcher";
import { resolveRsshubUrl } from "@/lib/feeds/rsshub";
import { getFeedFetchQueue } from "@/lib/jobs/queue";
import { assertFetchableUrl } from "@/lib/net/safe-fetch";

const PREFLIGHT_TIMEOUT_MS = 8_000;

export interface SubscribeDeps {
  findFeedByUrl: typeof findFeedByUrl;
  preflightFeed: typeof preflightFeed;
  subscribeFeed: typeof subscribeFeed;
  enqueueFeedFetch: (feedId: string, url: string) => Promise<void>;
}

export type SubscribeResult =
  | {
      subscribed: true;
      url: string;
      feedId: string;
      subscriptionId: string;
      folder: string | null;
    }
  | { subscribed: false; url: string; error: string; errorCode: string };

export const defaultSubscribeDeps: SubscribeDeps = {
  findFeedByUrl,
  preflightFeed,
  subscribeFeed,
  enqueueFeedFetch: async (feedId, url) => {
    try {
      await getFeedFetchQueue().add(
        "fetch",
        { feedId, url },
        { jobId: `feed-${feedId}`, attempts: 1, removeOnComplete: true, removeOnFail: true },
      );
    } catch {
      // Non-fatal: subscription is persisted and will be fetched by the scheduler.
    }
  },
};

/**
 * Subscribe on behalf of an AI assistant: accepts a feed URL or an RSSHub path,
 * refuses a feed that cannot be read, and fetches it right away.
 */
export async function subscribeReachableFeed(
  userId: string,
  pathOrUrl: string,
  folder?: string,
  deps: SubscribeDeps = defaultSubscribeDeps,
): Promise<SubscribeResult> {
  const url = assertFetchableUrl(resolveRsshubUrl(pathOrUrl)).href;
  const existing = await deps.findFeedByUrl(url);
  if (!existing?.lastFetchedAt) {
    try {
      await deps.preflightFeed(url, PREFLIGHT_TIMEOUT_MS);
    } catch (err) {
      const { code, httpStatus } = err instanceof FeedError ? err : classifyError(err);
      return {
        subscribed: false,
        url,
        error: humanMessage(code, httpStatus),
        errorCode: code,
      };
    }
  }
  const { feedId, subscriptionId } = await deps.subscribeFeed(userId, url, folder);
  await deps.enqueueFeedFetch(feedId, url);
  return { subscribed: true, url, feedId, subscriptionId, folder: folder ?? null };
}
