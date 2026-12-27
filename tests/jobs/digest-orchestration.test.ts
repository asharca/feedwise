import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/email/subscription-settings", () => ({
  getDueSubscriptions: vi.fn(),
  claimWeeklyDigest: vi.fn(),
  getUserSMTPConfig: vi.fn(),
}));
vi.mock("@/lib/email/digest-articles", () => ({ getArticlesForEmail: vi.fn() }));
vi.mock("@/lib/email/digest-log", () => ({
  recordDigestSent: vi.fn(),
  logDigestSendWithArticles: vi.fn(),
}));
vi.mock("@/lib/email/sender", () => ({ sendDigest: vi.fn() }));

import {
  claimWeeklyDigest,
  getDueSubscriptions,
  getUserSMTPConfig,
} from "@/lib/email/subscription-settings";
import { getArticlesForEmail } from "@/lib/email/digest-articles";
import { recordDigestSent, logDigestSendWithArticles } from "@/lib/email/digest-log";
import { sendDigest } from "@/lib/email/sender";
import { processWeeklyDigests } from "@/lib/jobs/workers/digest-worker";

const cutoff = new Date("2026-12-28T08:00:00+08:00");
const next = new Date("2027-01-04T08:00:00+08:00");
const sub = { id: "sub-1", userId: "user-1", email: "u@example.com" };
const story = {
  id: "a1",
  title: "A weekly story",
  url: "https://example.com/news",
  summary: null,
  aiSummary: "The key development",
  importance: "high" as const,
  feedTitle: "f",
  feedId: "feed-1",
  publishedAt: cutoff,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(cutoff);
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.com");
  vi.mocked(getDueSubscriptions).mockResolvedValue([sub]);
  vi.mocked(claimWeeklyDigest).mockResolvedValue({
    markReadOnClick: false,
    autoSaveOnClick: false,
  });
  vi.mocked(getUserSMTPConfig).mockResolvedValue(null);
  vi.mocked(getArticlesForEmail).mockResolvedValue([story, { ...story, id: "duplicate" }]);
  vi.mocked(sendDigest).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("processWeeklyDigests", () => {
  it.each(["2026-12-28T07:59:59+08:00", "2026-12-29T00:00:00+08:00", "2027-01-01T08:00:00+08:00"])(
    "does not run outside the Shanghai Monday window (%s)",
    async (date) => {
      vi.setSystemTime(new Date(date));
      await processWeeklyDigests();
      expect(sendDigest).not.toHaveBeenCalled();
      expect(getDueSubscriptions).not.toHaveBeenCalled();
    },
  );

  it("sends a single issue at the Shanghai cutoff and logs only the selected source", async () => {
    await processWeeklyDigests();
    expect(claimWeeklyDigest).toHaveBeenCalledWith(sub.id, cutoff, next);
    expect(sendDigest).toHaveBeenCalledTimes(1);
    const email = vi.mocked(sendDigest).mock.calls[0][0];
    expect(email.subject).toContain("每周精选");
    expect(email.html).toContain("The key development");
    expect(email.html).toContain('href="https://example.com/news"');
    expect(email.html).not.toContain("/api/r?");
    expect(recordDigestSent).toHaveBeenCalledWith(sub.userId, ["a1"], 1);
  });

  it("only covers the latest closed week after downtime and honors signed click preferences", async () => {
    vi.setSystemTime(new Date("2026-12-28T11:37:00+08:00"));
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
    vi.mocked(claimWeeklyDigest).mockResolvedValue({
      markReadOnClick: false,
      autoSaveOnClick: true,
    });
    await processWeeklyDigests();
    expect(getArticlesForEmail).toHaveBeenCalledExactlyOnceWith(sub.userId, cutoff);
    expect(vi.mocked(sendDigest).mock.calls[0][0].html).toContain(
      "https://app.example.com/api/r?t=",
    );
  });

  it("skips an empty issue without sending or logging a success", async () => {
    vi.mocked(getArticlesForEmail).mockResolvedValue([]);
    await processWeeklyDigests();
    expect(sendDigest).not.toHaveBeenCalled();
    expect(recordDigestSent).not.toHaveBeenCalled();
    expect(logDigestSendWithArticles).not.toHaveBeenCalled();
  });

  it("does not send a second copy if a concurrent tick already claimed this issue", async () => {
    vi.mocked(claimWeeklyDigest).mockResolvedValueOnce(undefined);
    await processWeeklyDigests();
    expect(sendDigest).not.toHaveBeenCalled();
    expect(recordDigestSent).not.toHaveBeenCalled();
  });

  it("logs an SMTP failure without sending a second copy or marking the article delivered", async () => {
    vi.mocked(sendDigest).mockRejectedValue(new Error("smtp down"));
    await processWeeklyDigests();
    expect(sendDigest).toHaveBeenCalledTimes(1);
    expect(recordDigestSent).not.toHaveBeenCalled();
    expect(logDigestSendWithArticles).toHaveBeenCalledWith(
      "user-1",
      ["a1"],
      1,
      "failed",
      "smtp down",
    );
  });
});
