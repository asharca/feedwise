import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastInput } from "@/components/motion/animated-toast-stack";
import {
  cancelManualRefresh,
  settleManualRefresh,
  trackManualRefresh,
} from "@/lib/feeds/pending-refresh";
import { bindToaster } from "@/lib/toast";

describe("manual refresh feedback", () => {
  let shown: ToastInput[];

  beforeEach(() => {
    vi.useFakeTimers();
    shown = [];
    bindToaster((input) => {
      shown.push(input);
      return input.id ?? "";
    });
  });

  afterEach(() => {
    bindToaster(null);
    vi.useRealTimers();
  });

  it("resolves the loading toast with the failure reason", () => {
    trackManualRefresh("f1", "阮一峰");
    expect(shown[0]).toMatchObject({ status: "loading", id: "feed-refresh-f1" });

    settleManualRefresh({
      type: "feed.error",
      feedId: "f1",
      errorCode: "blocked",
      message: "被拦截",
    });
    expect(shown[1]).toMatchObject({
      status: "error",
      id: "feed-refresh-f1",
      description: "被拦截",
    });

    // Settled once; later scheduled fetches don't toast again.
    settleManualRefresh({ type: "feed.fetched", feedId: "f1" });
    expect(shown).toHaveLength(2);
  });

  it("reports new articles and ignores feeds nobody refreshed", () => {
    settleManualRefresh({ type: "articles.new", feedId: "other", count: 3 });
    expect(shown).toHaveLength(0);

    trackManualRefresh("f2", "Arch");
    settleManualRefresh({ type: "articles.new", feedId: "f2", count: 3 });
    expect(shown[1]).toMatchObject({ status: "success", title: "「Arch」新增 3 篇文章" });
  });

  it("falls back when no result arrives, and on enqueue failure", () => {
    trackManualRefresh("f3", "HN");
    vi.advanceTimersByTime(2 * 60_000);
    expect(shown[1]).toMatchObject({ status: "neutral", id: "feed-refresh-f3" });

    trackManualRefresh("f4", "HN");
    cancelManualRefresh("f4", "队列不可用");
    expect(shown[3]).toMatchObject({ status: "error", description: "队列不可用" });
  });
});
