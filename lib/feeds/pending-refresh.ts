import type { FeedwiseEvent } from "@/lib/events/types";
import { toast } from "@/lib/toast";

/**
 * Manual refreshes run in the worker; their outcome only arrives later as an
 * SSE event. This tracks which feeds the user asked to refresh so the result
 * (new articles, up to date, or the failure reason) can resolve the
 * "refreshing…" toast instead of leaving the user guessing.
 */

const PENDING_TTL_MS = 2 * 60_000;
const pending = new Map<
  string,
  { label: string; toastId: string; timer: ReturnType<typeof setTimeout> }
>();

export function trackManualRefresh(feedId: string, label: string): void {
  const previous = pending.get(feedId);
  if (previous) clearTimeout(previous.timer);
  const toastId = `feed-refresh-${feedId}`;
  toast.loading(`正在刷新「${label}」…`, { id: toastId });
  const timer = setTimeout(() => {
    pending.delete(feedId);
    toast.message(`「${label}」仍在刷新`, {
      id: toastId,
      description: "结果出来后订阅列表会自动更新。",
    });
  }, PENDING_TTL_MS);
  pending.set(feedId, { label, toastId, timer });
}

export function cancelManualRefresh(feedId: string, reason: string): void {
  const entry = pending.get(feedId);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(feedId);
  toast.error(`无法刷新「${entry.label}」`, { id: entry.toastId, description: reason });
}

/** Resolves the pending toast for a feed event; no-op for feeds nobody refreshed. */
export function settleManualRefresh(event: FeedwiseEvent): void {
  if (
    event.type !== "feed.error" &&
    event.type !== "feed.fetched" &&
    event.type !== "articles.new"
  ) {
    return;
  }
  const entry = pending.get(event.feedId);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(event.feedId);
  const { label, toastId } = entry;
  if (event.type === "feed.error") {
    toast.error(`「${label}」刷新失败`, {
      id: toastId,
      description: event.message,
      duration: 8000,
    });
  } else if (event.type === "articles.new") {
    toast.success(`「${label}」新增 ${event.count} 篇文章`, { id: toastId });
  } else {
    toast.success(`「${label}」已是最新`, { id: toastId });
  }
}
