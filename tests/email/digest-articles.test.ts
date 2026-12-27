import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";

const { queries, getSubscriptionSettings } = vi.hoisted(() => ({
  queries: [] as { sql: string; params: unknown[] }[],
  getSubscriptionSettings: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: drizzle(async (sql, params) => {
    queries.push({ sql, params });
    return { rows: [] };
  }),
}));
vi.mock("@/lib/email/subscription-settings", () => ({ getSubscriptionSettings }));

import { getArticlesForEmail } from "@/lib/email/digest-articles";

const cutoff = new Date("2027-01-04T08:00:00+08:00");

beforeEach(() => {
  queries.length = 0;
});

describe("weekly article scope", () => {
  it("limits even a first issue to one complete week of arrivals, excluding hidden and delivered items", async () => {
    getSubscriptionSettings.mockResolvedValue({ selectedFeeds: [], selectedTags: [] });
    await getArticlesForEmail("reader", cutoff);
    const [{ sql, params }] = queries;
    expect(params).toEqual(
      expect.arrayContaining(["2026-12-28T00:00:00.000Z", cutoff.toISOString()]),
    );
    expect(sql).toMatch(/"articles"\."created_at" > \$\d+ and "articles"\."created_at" <= \$\d+/);
    expect(sql).toContain('"subscriptions"."user_id"');
    expect(sql).toContain('"is_hidden"');
    expect(sql).toContain('not exists (select 1 from "email_sent_articles"');
  });

  it("applies selected feeds or owned tags inside the reader's subscription scope", async () => {
    getSubscriptionSettings.mockResolvedValue({
      selectedFeeds: ["feed-1"],
      selectedTags: ["tag-1"],
    });
    await getArticlesForEmail("reader", cutoff);
    const [{ sql, params }] = queries;
    expect(params).toEqual(expect.arrayContaining(["reader", "feed-1", "tag-1"]));
    expect(sql).toMatch(/"feeds"\."id" in .* or exists .*"article_tags"/);
    expect(sql).toContain('"tags"."user_id"');
    expect(sql).toContain('"article_tags"."article_id" = "articles"."id"');
  });
});
